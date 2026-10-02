import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PLUGIN_COMMAND_ID_PATTERN, validPluginCommandIdentity } from './plugin-command-identity.mjs';

test('Plugin command UUIDs are canonical and reject malformed or ambiguous identities', () => {
  for (const value of ['12345678-1234-4123-8123-123456789abc', '12345678-1234-8123-b123-123456789abc']) {
    assert.equal(validPluginCommandIdentity(value), true);
  }
  for (const value of [null, undefined, 1, {}, '', '12345678-1234-4123-8123-123456789ABC',
    '00000000-0000-0000-0000-000000000000', '12345678-1234-9123-8123-123456789abc',
    '12345678-1234-4123-7123-123456789abc', '12345678123441238123123456789abc',
    '12345678-1234-4123-8123-123456789abc\n', ' 12345678-1234-4123-8123-123456789abc']) {
    assert.equal(validPluginCommandIdentity(value), false);
  }
});

test('OpenAPI requires the exact shared Plugin command UUID constraint', async () => {
  const source = await readFile(new URL('../../../api/openapi/openapi.yaml', import.meta.url), 'utf8');
  const schema = JSON.parse(source.match(/^    InvokePluginApplicationInput: (.+)$/mu)![1]!) as {
    required: string[]; properties: { idempotency_key: { type: string; format: string; pattern: string; minLength: number; maxLength: number } };
  };
  assert.ok(schema.required.includes('idempotency_key'));
  assert.equal(schema.properties.idempotency_key.type, 'string');
  assert.equal(schema.properties.idempotency_key.format, 'uuid');
  assert.equal(schema.properties.idempotency_key.pattern, PLUGIN_COMMAND_ID_PATTERN);
  assert.equal(schema.properties.idempotency_key.minLength, 36);
  assert.equal(schema.properties.idempotency_key.maxLength, 36);
});
