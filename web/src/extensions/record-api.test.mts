import assert from 'node:assert/strict';
import test from 'node:test';
import { createPluginRecordClient } from './record-api.ts';
import type { apiRequest } from '@platform/api-client';

const id = '12345678-1234-4123-8123-123456789abc';
test('record client pins the owner/version and uses only canonical bounded resource paths', async () => {
  const calls: { path: string; options: RequestInit | undefined }[] = [];
  const transport: typeof apiRequest = async <T,>(path: string, options?: RequestInit) => {
    calls.push({ path, options }); return {} as T;
  };
  const client = createPluginRecordClient('text-analysis', '1.0.0', '9', new AbortController().signal, transport);
  const signal = new AbortController().signal;
  await client.list('analyses', { locale: 'bn', fields: ['note'], afterId: id, limit: 2 }, signal);
  await client.get('analyses', id, 'bn', signal);
  await client.create('analyses', { idempotency_key: id, values: { note: 'Saved' } }, signal);
  await client.replace('analyses', id, { revision: '1', values: { note: 'Changed' } }, signal);
  await client.delete('analyses', id, '2', signal);
  await client.translate('analyses', id, 'bn', 'note', { revision: '2', value: 'Translated' }, signal);
  await client.reset('analyses', id, 'bn', 'note', '3', signal);
  assert.deepEqual(calls.map(({ options }) => options?.method), ['GET', 'GET', 'POST', 'PUT', 'DELETE', 'PUT', 'DELETE']);
  for (const call of calls) {
    assert.ok(call.path.startsWith('/api/v1/extensions/text-analysis/records/analyses'));
    assert.equal(new Headers(call.options?.headers).get('x-plugin-version'), '1.0.0');
    assert.equal(new Headers(call.options?.headers).get('x-plugin-activation-generation'), '9');
    assert.ok(call.options?.signal instanceof AbortSignal);
  }
  assert.deepEqual(JSON.parse(String(calls[2]!.options?.body)), { idempotency_key: id, values: { note: 'Saved' } });
  assert.equal(new URL(calls[0]!.path, 'http://localhost').searchParams.get('after_id'), id);
});

test('malformed identities and retired UI lifetime reject before fetching and abort ongoing work', async () => {
  let fetches = 0; const signals: AbortSignal[] = [];
  const lifetime = new AbortController();
  const transport: typeof apiRequest = async <T,>(_path: string, options?: RequestInit) => { fetches += 1; if (options?.signal) signals.push(options.signal); return {} as T; };
  const client = createPluginRecordClient('text-analysis', '1.0.0', '9', lifetime.signal, transport);
  const signal = new AbortController().signal;
  assert.throws(() => client.get('../other', id, undefined, signal), TypeError);
  assert.throws(() => client.get('analyses', 'not-a-uuid', undefined, signal), TypeError);
  assert.throws(() => client.translate('analyses', id, 'bn\n', 'note', { revision: '1', value: 'Saved' }, signal), TypeError);
  assert.equal(fetches, 0);
  await client.get('analyses', id, undefined, signal);
  assert.equal(fetches, 1);
  lifetime.abort(new Error('Retired'));
  assert.equal(signals[0]?.aborted, true);
  assert.throws(() => client.get('analyses', id, undefined, signal), /Retired/u);
  assert.equal(fetches, 1);
});

test('same-version activation replacement uses a new fixed header while the old client never adopts it', async () => {
  const generations: (string | null)[] = [];
  const transport: typeof apiRequest = async <T,>(_path: string, options?: RequestInit) => {
    generations.push(new Headers(options?.headers).get('x-plugin-activation-generation')); return {} as T;
  };
  const signal = new AbortController().signal;
  const oldClient = createPluginRecordClient('text-analysis', '1.0.0', '9', signal, transport);
  const nextClient = createPluginRecordClient('text-analysis', '1.0.0', '10', signal, transport);
  await oldClient.create('analyses', { idempotency_key: id, values: { note: 'Saved' } }, signal);
  await nextClient.create('analyses', { idempotency_key: id, values: { note: 'Saved' } }, signal);
  await oldClient.create('analyses', { idempotency_key: id, values: { note: 'Saved' } }, signal);
  assert.deepEqual(generations, ['9', '10', '9']);
  for (const invalid of ['', '0', '01', '9223372036854775808']) assert.throws(() =>
    createPluginRecordClient('text-analysis', '1.0.0', invalid, signal, transport), TypeError);
  assert.equal(generations.length, 3);
});

test('a transport that ignores cancellation cannot deliver a late result into a retired UI lifetime', async () => {
  let finish!: (value: unknown) => void;
  const gate = new Promise<unknown>((resolve) => { finish = resolve; });
  const transport: typeof apiRequest = async <T,>() => await gate as T;
  const lifetime = new AbortController();
  const client = createPluginRecordClient('text-analysis', '1.0.0', '9', lifetime.signal, transport);
  const pending = client.get('analyses', id, undefined, new AbortController().signal);
  lifetime.abort(new Error('Retired activation'));
  finish({ id, revision: '1' });
  await assert.rejects(pending, /Retired activation/u);
});
