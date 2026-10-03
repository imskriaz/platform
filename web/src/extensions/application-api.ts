import { apiRequest, queryKeys, type PluginApplicationDescriptor, type PluginApplicationPage, type PluginApplicationSettings, type ReplacePluginApplicationSettingsInput, type PluginApplicationResult, type InvokePluginApplicationInput } from '@platform/api-client';
import { useQuery } from '@tanstack/react-query';
import type { MutatePluginApplicationSettingInput } from '@platform/api-client';
import { pluginOperationCommandExpiry, pluginOperationCommandPolicy } from '@platform/api-client/plugin-operation-command';
import { validExtensionVersion, validPluginActivationGeneration } from '@platform/extensions';

// Plugin lifecycle mutations already invalidate this canonical owning prefix.
export const applicationKeys = {
  list: [...queryKeys.adminPlugins, 'applications'] as const,
  descriptor: (key: string) => [...queryKeys.adminPlugins, 'applications', key] as const,
  settings: (key: string, locale?: string) => [...queryKeys.adminPlugins, 'applications', key, 'settings', locale ?? null] as const,
};

export function usePluginApplications(enabled = true) {
  return useQuery({ queryKey: applicationKeys.list, queryFn: ({ signal }) => apiRequest<PluginApplicationPage>('/api/v1/extensions', { signal }), enabled, retry: false });
}

export function usePluginApplication(key: string) {
  return useQuery({ queryKey: applicationKeys.descriptor(key), queryFn: ({ signal }) => apiRequest<PluginApplicationDescriptor>(`/api/v1/extensions/${encodeURIComponent(key)}/descriptor`, { signal }), retry: false });
}

export function usePluginApplicationSettings(key: string, enabled: boolean, locale?: string) {
  return useQuery({ queryKey: applicationKeys.settings(key, locale), queryFn: ({ signal }) => loadPluginApplicationSettings(key, signal, locale), enabled, retry: false });
}

export function loadPluginApplicationSettings(key: string, signal: AbortSignal, locale?: string) {
  return apiRequest<PluginApplicationSettings>(applicationSettingsPath(key, locale), { signal });
}

export function applicationSettingsPath(key: string, locale?: string) {
  const query = locale === undefined ? '' : `?${new URLSearchParams({ locale }).toString()}`;
  return `/api/v1/extensions/${encodeURIComponent(key)}/settings${query}`;
}

export function invokePluginApplication(key: string, operation: string, input: InvokePluginApplicationInput, signal: AbortSignal) {
  signal.throwIfAborted();
  if (pluginOperationCommandExpiry(input.idempotency_key) === null || !validPluginActivationGeneration(input.activation_generation) || !validExtensionVersion(input.version)
    || typeof input.revision !== 'string' || /^[a-f0-9]{64}$/u.exec(input.revision)?.[0] !== input.revision || new TextEncoder().encode(JSON.stringify(input)).byteLength > pluginOperationCommandPolicy.maximumRequestBodyBytes) {
    throw new TypeError('The operation command is invalid or expired.');
  }
  return apiRequest<PluginApplicationResult>(`/api/v1/extensions/${encodeURIComponent(key)}/operations/${encodeURIComponent(operation)}`, { method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
}

export function updatePluginApplicationSettings(key: string, input: ReplacePluginApplicationSettingsInput, signal: AbortSignal) {
  return apiRequest<PluginApplicationSettings>(`/api/v1/extensions/${encodeURIComponent(key)}/settings`, { method: 'PUT', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
}

export function mutatePluginApplicationSetting(key: string, fieldKey: string, input: MutatePluginApplicationSettingInput, signal: AbortSignal) {
  return apiRequest<PluginApplicationSettings>(`/api/v1/extensions/${encodeURIComponent(key)}/settings/${encodeURIComponent(fieldKey)}`,
    { method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
}
