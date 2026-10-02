import type { PluginApplicationSettings, MutatePluginApplicationSettingInput } from '@platform/api-client';
import type { PluginSetting, PluginScalar } from '@platform/extensions';

export function settingsEditorLocale(parameters: URLSearchParams) {
  const locale = parameters.get('settings_locale') ?? undefined;
  return { locale, valid: parameters.getAll('settings_locale').length <= 1
    && (locale === undefined || /^[a-z]{2,3}(?:-[A-Z]{2})?$/u.test(locale)) };
}

/** A selected Language is a view, never permission to clone an ancestor. */
export function settingEditorPolicy(field: PluginSetting, snapshot: PluginApplicationSettings) {
  const state = snapshot.fields[field.key];
  if (!state || !(field.key in snapshot.values)) throw new TypeError('The Setting view is incomplete.');
  const localized = snapshot.locale !== null;
  const primary = state.translation_state === 'primary' || state.translation_state === 'none';
  const local = state.source === 'site';
  const canWrite = !localized || field.kind === 'text' && local && !primary;
  const existing = local && (!localized || state.translation_state === 'saved');
  return { state, localized, primary, local, canWrite, existing,
    canReset: local && (!localized || state.translation_state === 'saved'),
    initialValue: existing ? snapshot.values[field.key]! : field.default };
}

export function settingFieldCommand(snapshot: PluginApplicationSettings, field: PluginSetting, action: 'override' | 'reset', value: PluginScalar): MutatePluginApplicationSettingInput {
  const policy = settingEditorPolicy(field, snapshot);
  if (action === 'reset') {
    if (!policy.canReset) throw new TypeError('This Setting has no local override to reset.');
    return { revision: snapshot.revision, locale: snapshot.locale, action, value: null };
  }
  if (!policy.canWrite) throw new TypeError('This Setting view is read-only.');
  return { revision: snapshot.revision, locale: snapshot.locale, action, value };
}
