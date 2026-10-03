import assert from 'node:assert/strict';
import test from 'node:test';
import { readPluginBody, PLUGIN_REQUEST_MAX_BYTES } from './plugin-request-body.ts';

function streamRequest(chunks: readonly Uint8Array[], onCancel = () => undefined, signal?: AbortSignal) {
  let next = 0;
  return new Request('http://localhost/api/v1/extensions/example', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: new ReadableStream<Uint8Array>({ pull(controller) { const chunk = chunks[next++]; if (chunk) controller.enqueue(chunk); else controller.close(); }, cancel: onCancel }),
    ...(signal ? { signal } : {}), duplex: 'half' } as RequestInit);
}
test('body reader accepts split UTF-8 and tiny chunks without per-chunk retained arrays', async () => {
  const bytes = new TextEncoder().encode(JSON.stringify({ note: 'বাংলা🙂' }));
  const chunks = Array.from(bytes, (byte) => Uint8Array.of(byte));
  assert.deepEqual(await readPluginBody(streamRequest(chunks), ['note']), { note: 'বাংলা🙂' });
  await assert.rejects(readPluginBody(streamRequest([Uint8Array.of(0xff)]), ['note']), TypeError);
});

test('optional fields may be absent without admitting missing required or undeclared fields', async () => {
  const request = (value: unknown) => new Request('http://localhost/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(value) });
  assert.deepEqual(await readPluginBody(request({ payload: {} }), ['payload'], ['delay_ms']), { payload: {} });
  assert.deepEqual(await readPluginBody(request({ payload: {}, delay_ms: 0 }), ['payload'], ['delay_ms']), { payload: {}, delay_ms: 0 });
  for (const value of [{ delay_ms: 0 }, { payload: {}, tenant: 'other' }]) {
    await assert.rejects(readPluginBody(request(value), ['payload'], ['delay_ms']), TypeError);
  }
});
test('streamed capacity, unknown/missing fields and content type fail before consumers receive data', async () => {
  let cancelled = false;
  const request = streamRequest([new Uint8Array(PLUGIN_REQUEST_MAX_BYTES + 1)], () => { cancelled = true; });
  await assert.rejects(readPluginBody(request, ['note']), TypeError); assert.equal(cancelled, true);
  for (const value of [{ note: 'Saved', scope: 'other' }, {}, ['Saved'], null]) {
    await assert.rejects(readPluginBody(new Request('http://localhost/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(value) }), ['note']), TypeError);
  }
  await assert.rejects(readPluginBody(new Request('http://localhost/', { method: 'POST', body: '{}' }), ['note']), TypeError);
});
