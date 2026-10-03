import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createPluginOperationCommandKey, isPluginOperationCommandKey, pluginOperationCommandExpiry, pluginOperationCommandPolicy } from './plugin-operation-command.ts';

test('Plugin operation policy is frozen and bounds every persisted command surface', () => {
  assert.ok(Object.isFrozen(pluginOperationCommandPolicy));
  assert.deepEqual(pluginOperationCommandPolicy, {
    lifetimeMs: 86_400_000, futureSkewMs: 30_000, maximumPendingPerUserSite: 256, cleanupBatch: 64,
    maximumRequestBodyBytes: 524_288, maximumBrowserCommandBytes: 532_480,
    maximumReceiptBytes: 65_536, maximumRecordWitnesses: 128, maximumCapabilities: 128,
  });
});

test('operation UUIDv7 pins immutable expiry and independent random identities', () => {
  const now = 1_800_000_000_000;
  const keys = Array.from({ length: 1_000 }, () => createPluginOperationCommandKey(now));
  assert.equal(new Set(keys).size, keys.length);
  for (const key of keys) {
    assert.equal(isPluginOperationCommandKey(key), true);
    assert.equal(pluginOperationCommandExpiry(key, now), now + pluginOperationCommandPolicy.lifetimeMs);
    assert.equal(pluginOperationCommandExpiry(key, now + pluginOperationCommandPolicy.lifetimeMs - 1), now + pluginOperationCommandPolicy.lifetimeMs);
    assert.equal(pluginOperationCommandExpiry(key, now + pluginOperationCommandPolicy.lifetimeMs), null);
    assert.equal(pluginOperationCommandExpiry(key, now + pluginOperationCommandPolicy.lifetimeMs + 1), null);
  }
  assert.equal(pluginOperationCommandExpiry(createPluginOperationCommandKey(now + 30_000), now), now + 30_000 + pluginOperationCommandPolicy.lifetimeMs);
  assert.equal(pluginOperationCommandExpiry(createPluginOperationCommandKey(now + 30_001), now), null);
  assert.equal(pluginOperationCommandExpiry(createPluginOperationCommandKey(0), 0), pluginOperationCommandPolicy.lifetimeMs);
  assert.equal(isPluginOperationCommandKey(createPluginOperationCommandKey(2 ** 48 - 1)), true);
});

test('operation syntax and clocks fail closed without accepting other UUID versions or variants', () => {
  const now = 1_800_000_000_000;
  const key = createPluginOperationCommandKey(now);
  for (const value of [undefined, null, 1, {}, '', key.toUpperCase(), key + '\n', ' ' + key,
    key.replace(/-7/u, '-4'), key.replace(/-7/u, '-8'), key.slice(0, 19) + '7' + key.slice(20),
    key.slice(0, 19) + 'c' + key.slice(20), '00000000-0000-0000-0000-000000000000']) {
    assert.equal(isPluginOperationCommandKey(value), false);
    assert.equal(pluginOperationCommandExpiry(value, now), null);
  }
  for (const clock of [-1, 0.5, Number.NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER, 2 ** 48]) {
    assert.equal(pluginOperationCommandExpiry(key, clock), null);
    assert.throws(() => createPluginOperationCommandKey(clock), TypeError);
  }
});

test('OpenAPI pins command version/generation and the exact operation UUIDv7 syntax', async () => {
  const source = await readFile(new URL('../../../api/openapi/openapi.yaml', import.meta.url), 'utf8');
  const schema = JSON.parse(source.match(/^    InvokePluginApplicationInput: (.+)$/mu)![1]!);
  assert.deepEqual([...schema.required].sort(), ['activation_generation', 'idempotency_key', 'input', 'revision', 'version']);
  assert.equal(schema.additionalProperties, false);
  const identity = schema.properties.idempotency_key;
  assert.equal(identity.type, 'string'); assert.equal(identity.format, 'uuid');
  assert.equal(identity.minLength, 36); assert.equal(identity.maxLength, 36);
  const pattern = new RegExp(identity.pattern, 'u');
  assert.equal(pattern.test(createPluginOperationCommandKey(1_800_000_000_000)), true);
  assert.equal(pattern.test('12345678-1234-4123-8123-123456789abc'), false);
  assert.equal(identity.pattern, '^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$');
  assert.match(identity.description, /exact same version, activation generation, input and settings revision/u);
  assert.match(identity.description, /24-hour expiry, enforced even after receipt pruning/u);
  assert.deepEqual(schema.properties.activation_generation, { $ref: '#/components/schemas/PluginActivationGeneration' });
  const result = JSON.parse(source.match(/^    PluginApplicationResult: (.+)$/mu)![1]!);
  assert.deepEqual([...result.required].sort(), ['activation_generation', 'output', 'version']);
  assert.deepEqual(result.properties.activation_generation, schema.properties.activation_generation);
  assert.deepEqual(result.properties.version, schema.properties.version);
});
