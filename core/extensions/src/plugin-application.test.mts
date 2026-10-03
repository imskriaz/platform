import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { parsePluginApplication, parsePluginManifest, validatePluginValues, validatePluginSettingValues, MAX_PLUGIN_SETTING_VALUE_BYTES } from './manifest.ts';

const referenceSource = JSON.parse(readFileSync(new URL('../../../plugins/text-analysis/manifest.json', import.meta.url), 'utf8'));
const source = structuredClone(referenceSource);
source.application.settings = source.application.settings.filter((field: { kind: string }) => field.kind === 'integer');
source.application.messages = source.application.messages.filter((message: string) => message !== 'Heading');

test('signed application declares a complete bounded screen, settings and catalog surface', () => {
  const manifest = parsePluginManifest(referenceSource);
  assert.equal(manifest.application!.operations[0]!.key, 'text-analysis.analyze');
  assert.equal(Object.isFrozen(manifest.application!.settings[0]), true);
  assert.deepEqual(validatePluginValues(manifest.application!.operations[0]!.input, { text: 'hello' }), { text: 'hello' });
  assert.deepEqual(validatePluginSettingValues(manifest.application!.settings, { word_limit: 2, heading: '' }), { word_limit: 2, heading: '' });
  assert.deepEqual(validatePluginSettingValues(manifest.application!.settings, { word_limit: 2, heading: 'বাংলা 😀' }), { word_limit: 2, heading: 'বাংলা 😀' });
});

test('text settings declare a bounded empty default while values preserve empty and multilingual text', () => {
  const application = structuredClone(source.application);
  application.settings.push({ key: 'heading', label: 'Heading', kind: 'text', maxLength: 160, default: '' });
  application.messages.push('Heading');
  const parsed = parsePluginApplication(application, 'text-analysis');
  assert.equal(parsed.settings[1]!.kind, 'text'); assert.ok(Object.isFrozen(parsed.settings[1]));
  for (const heading of ['', 'বাংলা 😀']) assert.deepEqual(validatePluginValues(parsed.settings, { word_limit: 2, heading }), { word_limit: 2, heading });
  for (const value of [undefined, null, 'Default heading', false, 0]) {
    const invalid = structuredClone(application); invalid.settings[1].default = value;
    assert.throws(() => parsePluginApplication(invalid, 'text-analysis'), /invalid/u);
  }
  for (const maxLength of [0, 32769, 1.5, Infinity]) {
    const invalid = structuredClone(application); invalid.settings[1].maxLength = maxLength;
    assert.throws(() => parsePluginApplication(invalid, 'text-analysis'), /invalid/u);
  }
  for (const heading of ['a'.repeat(161), '\u0000', '\uD800', 1, false]) assert.throws(() =>
    validatePluginValues(parsed.settings, { word_limit: 2, heading }), /invalid/u);
});

test('complete Setting values enforce an exact serialized UTF-8 budget alongside field limits', () => {
  const application = structuredClone(source.application);
  for (let index = 0; index < 8; index += 1) {
    application.settings.push({ key: `heading_${index}`, label: `Heading ${index}`, kind: 'text', maxLength: 32768, default: '' });
    application.messages.push(`Heading ${index}`);
  }
  const parsed = parsePluginApplication(application, 'text-analysis');
  const values: Record<string, string | number> = { word_limit: 2 };
  for (let index = 0; index < 8; index += 1) values[`heading_${index}`] = 'a'.repeat(32768);
  const excess = Buffer.byteLength(JSON.stringify(values)) - MAX_PLUGIN_SETTING_VALUE_BYTES;
  values.heading_7 = 'a'.repeat(32768 - excess);
  assert.equal(Buffer.byteLength(JSON.stringify(values)), MAX_PLUGIN_SETTING_VALUE_BYTES);
  assert.equal(validatePluginSettingValues(parsed.settings, values).heading_7, values.heading_7);
  assert.throws(() => validatePluginSettingValues(parsed.settings, { ...values, heading_7: `${values.heading_7}a` }), /invalid/u);
  assert.throws(() => validatePluginSettingValues(parsed.settings, { ...values, heading_7: '😀'.repeat(16384) }), /invalid/u);
});

test('descriptors reject namespace escape, stale messages, invisible operations and executable keys', () => {
  const copy = () => structuredClone(source.application);
  let descriptor = copy(); descriptor.operations[0].key = 'other.analyze';
  assert.throws(() => parsePluginApplication(descriptor, 'text-analysis'), /invalid/u);
  descriptor = copy(); descriptor.messages.push('Unused label');
  assert.throws(() => parsePluginApplication(descriptor, 'text-analysis'), /invalid/u);
  descriptor = copy(); descriptor.messages.splice(0, 1);
  assert.throws(() => parsePluginApplication(descriptor, 'text-analysis'), /invalid/u);
  descriptor = copy(); descriptor.screens = [];
  assert.throws(() => parsePluginApplication(descriptor, 'text-analysis'), /invalid/u);
  descriptor = copy(); descriptor.operations[0].script = 'alert(1)';
  assert.throws(() => parsePluginApplication(descriptor, 'text-analysis'), /invalid/u);
});

test('operation values reject partial/extra fields, wrong types and resource excess', () => {
  const application = parsePluginApplication(source.application, 'text-analysis');
  for (const value of [{}, { text: 'hello', other: 'secret' }, { text: 1 }, { text: 'a'.repeat(32769) }, { text: '\u0000' }]) {
    assert.throws(() => validatePluginValues(application.operations[0]!.input, value), /invalid/u);
  }
  for (const value of [{ word_limit: 0 }, { word_limit: 32769 }, { word_limit: 1.5 }, { word_limit: true }]) {
    assert.throws(() => validatePluginValues(application.settings, value), /invalid/u);
  }
});
