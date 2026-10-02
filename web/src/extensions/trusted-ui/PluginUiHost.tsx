import { Component, useEffect, useMemo, useState, useRef, useCallback, type ReactNode } from 'react';
import { ErrorState, LoadingState } from '@platform/ui';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError, type PluginApplicationDescriptor, type PluginApplicationSettings } from '@platform/api-client';
import type { PluginUiScreenProps } from '@platform/plugin-ui-sdk/v1';
import { useAdminTranslations, useAdminLocale } from '@/components/admin-v2/adminLocalization';
import { useUnsavedChanges } from '@/components/admin-v2/useUnsavedChanges';
import { applicationKeys, invokePluginApplication, usePluginApplicationSettings } from '../application-api';
import { pluginUiLoader } from './loader';
import { registerPluginUi, type PluginUiRegistry } from './registry';
import { useExtensionTranslations } from '../owner-localization';
import { createOperationCommands } from '../operation-commands';
import { createPluginRecordClient } from '../record-api';
import { useSearchParams } from 'react-router';
import { validPluginCommandIdentity } from '@platform/extensions';

type PluginUiHostProps = { descriptor: PluginApplicationDescriptor; screenKey: string; settings: PluginApplicationSettings };

function browserCommandStorage(): Storage | undefined {
  try { return typeof globalThis.sessionStorage === 'object' ? globalThis.sessionStorage : undefined; }
  catch { return undefined; }
}

export function PluginUiHost(props: PluginUiHostProps) {
  const { descriptor } = props;
  return <PluginUiHostGeneration key={`${descriptor.plugin_key}:${descriptor.version}:${descriptor.activation_generation}`} {...props} />;
}

// Commands, dirty state and revoked registries belong to one activation identity.
function PluginUiHostGeneration({ descriptor, screenKey, settings }: PluginUiHostProps) {
  const __ = useAdminTranslations();
  const ownerTranslate = useExtensionTranslations();
  const locale = useAdminLocale();
  const hasText = descriptor.application.settings.some(({ kind }) => kind === 'text');
  const localized = usePluginApplicationSettings(descriptor.plugin_key, hasText, locale);
  const dirty = useRef(false);
  const setDirty = useCallback((value: boolean) => { dirty.current = value; }, []);
  const hasChanges = useCallback(() => dirty.current, []);
  useUnsavedChanges(hasChanges, __('Discard your unsaved changes?'));
  const queryClient = useQueryClient();
  const [parameters, setParameters] = useSearchParams();
  const commandStorage = useMemo(browserCommandStorage, []);
  const commandScope = `${descriptor.plugin_key}:${descriptor.version}:${descriptor.activation_generation}`;
  const commands = useMemo(() => createOperationCommands(
    descriptor.application.operations.map((operation) => operation.key),
    undefined,
    commandStorage,
    commandScope,
  ), [commandStorage, commandScope, descriptor.application.operations]);
  const [attempt, setAttempt] = useState(0);
  const [registry, setRegistry] = useState<PluginUiRegistry>();
  const [failed, setFailed] = useState(false);
  const ui = descriptor.ui;
  const records = useMemo(() => registry ? createPluginRecordClient(descriptor.plugin_key, descriptor.version, descriptor.activation_generation, registry.signal) : undefined,
    [descriptor.plugin_key, descriptor.version, descriptor.activation_generation, registry]);
  useEffect(() => {
    const controller = new AbortController();
    let registered: PluginUiRegistry | undefined;
    setRegistry(undefined); setFailed(false);
    if (!ui || ui.text_domain !== descriptor.text_domain) { setFailed(true); return () => controller.abort(); }
    void pluginUiLoader.load(descriptor.plugin_key, ui, controller.signal).then((module) => {
      if (controller.signal.aborted) return;
      registered = registerPluginUi(module, descriptor.plugin_key, ui.screens);
      setRegistry(registered);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => { controller.abort(); registered?.revoke(); };
  }, [descriptor.plugin_key, descriptor.text_domain, descriptor.activation_generation, ui, attempt]);
  const retry = () => { void queryClient.invalidateQueries({ queryKey: applicationKeys.descriptor(descriptor.plugin_key) }); setAttempt((value) => value + 1); };
  if (!ui || !ui.screens.includes(screenKey)) return <ErrorState title={__('Extension unavailable')} onRetry={retry} />;
  if (failed) return <ErrorState title={__('The extension screen could not be loaded.')} onRetry={retry} />;
  if (hasText && localized.isLoading) return <LoadingState message={__('Loading settings…')} />;
  if (hasText && (localized.error || !localized.data)) return <ErrorState title={__('Settings could not be loaded.')} onRetry={() => { void localized.refetch(); }} />;
  if (!registry || !records) return <LoadingState message={__('Loading workspace')} />;
  const Screen = registry.screen(screenKey);
  if (!Screen) return <ErrorState title={__('Extension unavailable')} onRetry={retry} />;
  const invoke: PluginUiScreenProps['invoke'] = async (operationKey, input, signal) => {
    if (!registry.screen(screenKey) || !descriptor.application.operations.some((operation) => operation.key === operationKey)) throw new Error('The Plugin UI operation is unavailable.');
    try {
      const command = commands.input(operationKey, settings.revision, input);
      const result = await invokePluginApplication(descriptor.plugin_key, operationKey, command, AbortSignal.any([signal, registry.signal]));
      commands.complete(operationKey, command.idempotency_key);
      if (result.version !== descriptor.version) { retry(); throw new Error('The Plugin UI generation changed.'); }
      return result;
    } catch (error) {
      if (error instanceof ApiError && [401, 403, 404, 409].includes(error.status)) void queryClient.invalidateQueries({ queryKey: applicationKeys.descriptor(descriptor.plugin_key) });
      throw error;
    }
  };
  const selected = parameters.get('record');
  if (selected !== null && !validPluginCommandIdentity(selected)) return <ErrorState title={__('Extension unavailable')} onRetry={() => {
    const next = new URLSearchParams(parameters); next.delete('record'); setParameters(next);
  }} />;
  const selectRecord = (id: string | null) => {
    if (id !== null && !validPluginCommandIdentity(id)) throw new TypeError('The record identity is invalid.');
    const next = new URLSearchParams(parameters); if (id === null) next.delete('record'); else next.set('record', id);
    setParameters(next);
  };
  return <PluginUiBoundary key={`${ui.generation}:${attempt}:${locale}`} message={__('The extension screen could not be loaded.')} retry={retry}><Screen descriptor={descriptor} screenKey={screenKey} settings={settings} localizedSettings={hasText ? localized.data! : settings} translate={ownerTranslate} invoke={invoke} discardOperation={commands.discard}
    records={records} locale={locale} setDirty={setDirty} selectedRecordId={selected && validPluginCommandIdentity(selected) ? selected : null} selectRecord={selectRecord} /></PluginUiBoundary>;
}

class PluginUiBoundary extends Component<{ children: ReactNode; message: string; retry(): void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <ErrorState title={this.props.message} onRetry={this.props.retry} /> : this.props.children; }
}
