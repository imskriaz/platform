import type { NetworkSettings, UpdateNetworkSettingsInput } from '@alumnicommons/api-client';

const editableKeys = ['network_name', 'phone', 'locale', 'timezone'] as const;

export function networkSettingsChanged(draft: NetworkSettings, saved: NetworkSettings): boolean {
  return editableKeys.some((key) => draft[key] !== saved[key]);
}

export function networkSettingsInput(draft: NetworkSettings): UpdateNetworkSettingsInput {
  return {
    network_name: draft.network_name.trim(),
    phone: draft.phone.trim(),
    locale: draft.locale,
    timezone: draft.timezone,
    revision: draft.revision,
  };
}

export function isNetworkSettingsRevisionConflict(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'revision_conflict';
}
