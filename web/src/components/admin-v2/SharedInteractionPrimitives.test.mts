import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const roots = [
  new URL('../../features/forms/FormEditorWorkspace.tsx', import.meta.url),
  new URL('../notifications/NotificationsPage.tsx', import.meta.url),
  new URL('../../../../core/ui/src/field-schema-builder.tsx', import.meta.url),
  new URL('./AssetPickerDialog.tsx', import.meta.url),
  new URL('./DatabaseWorkspace.tsx', import.meta.url),
  new URL('./CustomiserWorkspace.tsx', import.meta.url),
  new URL('../../features/profile/ProfileFieldsWorkspace.tsx', import.meta.url),
  new URL('./UserEditorWorkspaces.tsx', import.meta.url),
  new URL('./PostTaxonomyPanels.tsx', import.meta.url),
];

const settingsFields = [
  new URL('./ManagedChannelConnectionDialog.tsx', import.meta.url),
  new URL('./NetworkSettingsWorkspace.tsx', import.meta.url),
  new URL('./NotificationDeliveryWorkspace.tsx', import.meta.url),
  new URL('./PermalinkSettingsWorkspace.tsx', import.meta.url),
  new URL('./SiteConfigurationFields.tsx', import.meta.url),
  new URL('./SiteRegionalSelects.tsx', import.meta.url),
  new URL('./SiteSettingsWorkspace.tsx', import.meta.url),
  new URL('./SiteURLAliasesEditor.tsx', import.meta.url),
];

test('feature code uses shared interaction primitives instead of local tab or accordion markup', async () => {
  const sources = await Promise.all(roots.map((url) => readFile(url, 'utf8')));
  for (const source of sources) {
    assert.doesNotMatch(source, /role="tablist"/u);
    assert.doesNotMatch(source, /role="tabpanel"/u);
    assert.doesNotMatch(source, /<details|<summary/u);
  }
});

test('structured settings fields use the shared admin field renderer', async () => {
  const sources = await Promise.all(settingsFields.map((url) => readFile(url, 'utf8')));
  for (const source of sources) {
    assert.match(source, /AdminFormControl/u);
    assert.doesNotMatch(source, /<(?:input|textarea|select)\b/u);
  }
});
