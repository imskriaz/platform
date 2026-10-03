import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parsePluginManifest } from '@platform/extensions';
import type { PluginUiScreenProps } from '@platform/plugin-ui-sdk/v1';
import { register } from '../../../plugins/text-analysis/ui/index.tsx';
import { createPluginRecordClient } from './record-api.ts';

test('registered reference UI presents admitted locale values, including empty and escaped fallback text', async () => {
  const source = parsePluginManifest(JSON.parse(await readFile(new URL('../../../plugins/text-analysis/manifest.json', import.meta.url), 'utf8')));
  const controller = new AbortController();
  let Screen: ComponentType<PluginUiScreenProps> | undefined;
  register({ signal: controller.signal, registerScreen(key, component) { assert.equal(key, 'text-analysis.analyzer'); Screen = component; } });
  assert.ok(Screen);
  const original = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('Static rendering must not issue requests.'); };
  try {
    for (const [state, heading] of [['saved', 'বাংলা 😀'], ['saved', ''], ['missing', '<script>Primary fallback</script>']] as const) {
      const settings: PluginUiScreenProps['settings'] = { revision: 'a'.repeat(64), locale: null, primary_locale: 'en',
        values: { word_limit: 2, heading: 'Primary configuration only' }, fields: {
          word_limit: { source: 'site', primary_locale: null, translation_state: 'none' },
          heading: { source: 'site', primary_locale: 'en', translation_state: 'primary' },
        } };
      const props: PluginUiScreenProps = { descriptor: { plugin_key: source.key, version: source.version, activation_generation: '9',
          text_domain: source.translation!.textDomain, can_manage_settings: true,
          application: JSON.parse(JSON.stringify(source.application)) },
        screenKey: 'text-analysis.analyzer', settings, localizedSettings: { ...settings, revision: 'b'.repeat(64), locale: 'bn',
          values: { ...settings.values, heading }, fields: { ...settings.fields, heading: { source: 'site', primary_locale: 'en', translation_state: state } } },
        records: createPluginRecordClient(source.key, source.version, '9', controller.signal), locale: 'bn',
        setDirty() {}, selectedRecordId: null, selectRecord() {}, translate: (message) => message,
        invoke: async () => { throw new Error('Rendering must not invoke an operation.'); }, discardOperation() { return true; },
      };
      const html = renderToStaticMarkup(createElement(Screen, props));
      assert.equal(html.includes('Primary configuration only'), false);
      assert.equal(html.includes('<script>'), false);
      if (state === 'missing') assert.ok(html.includes('&lt;script&gt;Primary fallback&lt;/script&gt;'));
      else if (heading) assert.ok(html.includes(heading));
      else assert.equal(html.includes('id="text-analysis-heading"'), false);
      assert.equal(props.settings.revision, 'a'.repeat(64));
    }
  } finally { controller.abort(); globalThis.fetch = original; }
});
