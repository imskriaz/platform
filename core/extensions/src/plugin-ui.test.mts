import assert from 'node:assert/strict';
import test from 'node:test';
import { parsePluginUi, PLUGIN_UI_ENTRY, PLUGIN_UI_MAX_SCREENS } from './plugin-ui.ts';

test('Plugin UI declarations pin one SDK entry and only signed owner screen contributions', () => {
  const declaration = parsePluginUi({ sdkVersion: 1, entry: PLUGIN_UI_ENTRY, screens: ['sample.screen'], messages: ['Sample'] }, 'sample', ['sample.screen']);
  assert.ok(Object.isFrozen(declaration)); assert.ok(Object.isFrozen(declaration.screens));
  for (const value of [
    { ...declaration, sdkVersion: 2 }, { ...declaration, entry: '../ui.mjs' }, { ...declaration, unknown: true },
    { ...declaration, screens: [] }, { ...declaration, screens: ['other.screen'] },
    { ...declaration, screens: ['sample.missing'] }, { ...declaration, screens: ['sample.screen', 'sample.screen'] },
    { ...declaration, screens: Array(PLUGIN_UI_MAX_SCREENS + 1).fill('sample.screen') },
    { ...declaration, messages: ['Sample', 'Sample'] }, { ...declaration, messages: [''] },
  ]) assert.throws(() => parsePluginUi(value, 'sample', ['sample.screen']), /invalid/u);
});
