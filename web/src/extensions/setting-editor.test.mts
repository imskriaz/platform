import assert from 'node:assert/strict';
import test from 'node:test';
import type { PluginApplicationSettings } from '@platform/api-client';
import type { PluginSetting } from '@platform/extensions';
import { settingEditorPolicy, settingFieldCommand, settingsEditorLocale } from './setting-editor.ts';

const field: PluginSetting = { key: 'heading', label: 'Heading', kind: 'text', maxLength: 160, default: '' };
function view(source: 'network' | 'site', translation: 'primary' | 'missing' | 'saved', value = 'Primary text'): PluginApplicationSettings {
  return { revision: 'a'.repeat(64), locale: translation === 'primary' ? null : 'bn', primary_locale: 'en', values: { heading: value },
    fields: { heading: { source, primary_locale: 'en', translation_state: translation } } };
}
test('inherited and missing views never seed authoring with another language value', () => {
  const inherited = view('network', 'primary');
  assert.equal(settingEditorPolicy(field, inherited).initialValue, '');
  assert.equal(settingFieldCommand(inherited, field, 'override', '').value, '');
  assert.throws(() => settingFieldCommand(inherited, field, 'reset', ''), TypeError);
  const inheritedLocale = view('network', 'saved', 'Ancestor translation');
  assert.equal(settingEditorPolicy(field, inheritedLocale).canWrite, false);
  assert.throws(() => settingFieldCommand(inheritedLocale, field, 'override', ''), TypeError);
  const missing = view('site', 'missing');
  assert.equal(settingEditorPolicy(field, missing).initialValue, '');
  assert.equal(settingEditorPolicy(field, missing).existing, false);
  assert.deepEqual(settingFieldCommand(missing, field, 'override', ''), { revision: missing.revision, locale: 'bn', action: 'override', value: '' });
  assert.throws(() => settingFieldCommand(missing, field, 'reset', ''), TypeError);
  const saved = view('site', 'saved', '');
  assert.equal(settingEditorPolicy(field, saved).existing, true);
  assert.deepEqual(settingFieldCommand(saved, field, 'reset', 'Ignored draft'), { revision: saved.revision, locale: 'bn', action: 'reset', value: null });
});
test('primary views preserve immutable language identity and non-text views cannot create translations', () => {
  const primary = view('site', 'primary');
  assert.equal(settingEditorPolicy(field, primary).initialValue, 'Primary text');
  const changedSiteLanguage = { ...primary, primary_locale: 'bn' };
  assert.equal(settingEditorPolicy(field, changedSiteLanguage).canWrite, true);
  assert.equal(settingEditorPolicy(field, changedSiteLanguage).canReset, true);
  assert.deepEqual(settingFieldCommand(changedSiteLanguage, field, 'override', 'Edited primary'),
    { revision: changedSiteLanguage.revision, locale: null, action: 'override', value: 'Edited primary' });
  const selectedPrimary = { ...primary, locale: 'en' };
  assert.equal(settingEditorPolicy(field, selectedPrimary).canWrite, false);
  const number: PluginSetting = { key: 'limit', label: 'Limit', kind: 'integer', minimum: 1, maximum: 100, default: 1 };
  const numeric = { ...primary, locale: 'bn', values: { limit: 20 }, fields: { limit: { source: 'site' as const, primary_locale: null, translation_state: 'none' as const } } };
  assert.equal(settingEditorPolicy(number, numeric).canWrite, false); assert.equal(settingEditorPolicy(number, numeric).canReset, false);
  assert.throws(() => settingEditorPolicy(field, { ...primary, fields: {} }), TypeError);
});
test('direct-entry language selection rejects duplicates, blanks and malformed selectors', () => {
  assert.deepEqual(settingsEditorLocale(new URLSearchParams()), { locale: undefined, valid: true });
  assert.deepEqual(settingsEditorLocale(new URLSearchParams('settings_locale=bn')), { locale: 'bn', valid: true });
  for (const query of ['settings_locale=', 'settings_locale=bn&settings_locale=en', 'settings_locale=en-us', 'settings_locale=bn%0A']) {
    assert.equal(settingsEditorLocale(new URLSearchParams(query)).valid, false);
  }
});
