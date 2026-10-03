import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { parsePluginManifest, parsePluginRuntime, validPluginActivationGeneration } from './manifest.ts';

test('activation identity is an exact positive PostgreSQL BIGINT string', () => {
  for (const value of ['1', '9', '9223372036854775807']) assert.equal(validPluginActivationGeneration(value), true);
  for (const value of [undefined, null, 9, '0', '-1', '01', '1.0', '1e3', ' 1', '1 ', '1\n', '1\r', '1\r\n',
    '1\u2028', '1\u2029', '\t1', '1\t', '9223372036854775808', '1'.repeat(1000)]) {
    assert.equal(validPluginActivationGeneration(value), false);
  }
});

const manifest = JSON.parse(readFileSync(new URL('../../../plugins/text-analysis/manifest.json', import.meta.url), 'utf8'));
test('runtime descriptor freezes exact capabilities, permission references, scoped jobs and allowlisted host services', () => {
  const parsed = parsePluginManifest(manifest);
  assert.equal(parsed.runtime!.tasks[0]!.key, 'text-analysis.verify');
  assert.ok(Object.isFrozen(parsed.runtime!.tasks[0]!.schedule!.payload));
  assert.deepEqual(parsed.runtime!.services, ['core.clock.read', 'plugin.settings.read', 'plugin.tasks.enqueue',
    'plugin.records.list', 'plugin.records.get', 'plugin.records.create', 'plugin.records.replace',
    'plugin.records.delete', 'plugin.records.translate', 'plugin.records.reset']);
  assert.equal(parsed.runtime!.hooks[0]!.event, 'core.posts.public.order.v1');
});
test('runtime descriptors reject privilege defaults, foreign namespace, SQL services, stale labels and invalid schedules', () => {
  const source = () => structuredClone(manifest.runtime);
  let value = source(); value.capabilities[0].defaults = { user: ['analyze'] };
  assert.throws(() => parsePluginRuntime(value, 'text-analysis'), /invalid/u);
  value = source(); value.capabilities[0].key = 'core.settings';
  assert.throws(() => parsePluginRuntime(value, 'text-analysis'), /invalid/u);
  value = source(); value.services.push('core.database.query');
  assert.throws(() => parsePluginRuntime(value, 'text-analysis'), /invalid/u);
  value = source(); value.operationPermissions[0].action = 'manage';
  assert.throws(() => parsePluginRuntime(value, 'text-analysis'), /invalid/u);
  value = source(); value.messages.push('Unused');
  assert.throws(() => parsePluginRuntime(value, 'text-analysis'), /invalid/u);
  value = source(); value.tasks[0].schedule.intervalMs = 1000;
  assert.throws(() => parsePluginRuntime(value, 'text-analysis'), /invalid/u);
  value = source(); value.tasks[0].schedule.payload = { words: 1 };
  assert.throws(() => parsePluginRuntime(value, 'text-analysis'), /invalid/u);
  value = source(); value.hooks[0].event = 'core.admin.posts.get';
  assert.throws(() => parsePluginRuntime(value, 'text-analysis'), /invalid/u);
  value = source(); value.hooks[0].kind = 'action';
  assert.throws(() => parsePluginRuntime(value, 'text-analysis'), /invalid/u);
  value = source(); value.hooks[0].key = 'other.order';
  assert.throws(() => parsePluginRuntime(value, 'text-analysis'), /invalid/u);
  value = source(); value.hooks[0].key = `text-analysis.${'a'.repeat(65)}`;
  assert.throws(() => parsePluginRuntime(value, 'text-analysis'), /invalid/u);
  const modified = structuredClone(manifest); modified.runtime.operationPermissions[0].operationKey = 'text-analysis.missing';
  assert.throws(() => parsePluginManifest(modified), /invalid/u);
});
