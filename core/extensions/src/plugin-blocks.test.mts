import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { parsePluginManifest } from './manifest.ts';
import { parsePluginBlocks } from './plugin-blocks.ts';

const manifest = JSON.parse(readFileSync(new URL('../../../plugins/text-analysis/manifest.json', import.meta.url), 'utf8'));
test('installed blocks freeze bounded typed content and compile named templates through the canonical shared engine', () => {
  const parsed = parsePluginManifest(manifest);
  const block = parsed.blocks!.definitions[0]!;
  assert.equal(block.key, 'text-analysis.callout'); assert.equal(block.entry, 'main');
  assert.ok(Object.isFrozen(block) && Object.isFrozen(block.fields) && Object.isFrozen(block.defaults) && Object.isFrozen(block.templates));
  assert.deepEqual(block.defaults, { heading: '', text: '' });
});
test('blocks reject foreign namespaces, stale labels, undeclared fields, executable markup and a second content/presentation authority', () => {
  const source = () => structuredClone(manifest.blocks);
  const invalid: ((value: ReturnType<typeof source>) => void)[] = [
    (value) => { value.definitions[0].key = 'other.callout'; },
    (value) => { value.definitions[0].key = `text-analysis.${'a'.repeat(65)}`; },
    (value) => { value.messages.push('Unused'); },
    (value) => { value.definitions[0].templates.main = '<p>{{ content.private }}</p>'; },
    (value) => { value.definitions[0].templates.main = '<script>alert(1)</script>'; },
    (value) => { value.definitions[0].templates.main = '<p class="raw-custom-color">{{ content.text }}</p>'; },
    (value) => { value.definitions[0].templates.main = '<p style="color:red">{{ content.text }}</p>'; },
    (value) => { value.definitions[0].templates.main = '<p>Undeclared user copy</p>'; },
    (value) => { value.definitions[0].templates.main = "@slot('settings')"; },
    (value) => { value.definitions[0].templates.main = "@include('missing')"; },
    (value) => { value.definitions[0].templates.main = "@include('main')"; },
    (value) => { value.definitions[0].templates.main = '{{ unregistered(content.text) }}'; },
    (value) => { value.definitions[0].defaults.heading = 'Authored text'; },
    (value) => { value.definitions[0].defaults.unregistered = 'data'; },
    (value) => { value.definitions[0].supports.push('arbitrary-css'); },
  ];
  for (const mutate of invalid) { const value = source(); mutate(value); assert.throws(() => parsePluginBlocks(value, 'text-analysis')); }
  const missingTranslation = structuredClone(manifest); delete missingTranslation.translation;
  assert.throws(() => parsePluginManifest(missingTranslation), /invalid/u);
});
