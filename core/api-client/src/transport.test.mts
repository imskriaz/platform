import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiClient, ApiError } from './transport.ts';

test('server dispatch preserves caller context and canonical API error/body parsing', async () => {
  const client = new ApiClient({ baseUrl: 'https://example.test/api/v1', sitePath: () => '/community/admin',
    transport: async (input, init) => {
      const request = new Request(input, init);
      assert.equal(request.url, 'https://example.test/api/v1/example');
      assert.equal(request.headers.get('cookie'), 'platform_session=opaque');
      assert.equal(request.headers.get('x-platform-site-path'), '/community/admin');
      return Response.json({ error: { code: 'conflict', message: 'Refresh and try again.' } }, { status: 409 });
    } });
  await assert.rejects(() => client.request('/example', { headers: { cookie: 'platform_session=opaque' } }),
    (error: unknown) => error instanceof ApiError && error.status === 409 && error.code === 'conflict');
});

test('stalled server response streams acknowledge deadline without waiting for upstream cancellation', { timeout: 2000 }, async () => {
  let cancelled = false;
  const client = new ApiClient({ baseUrl: 'https://example.test/api/v1', requestTimeoutMs: 10,
    transport: async () => new Response(new ReadableStream<Uint8Array>({ cancel() {
      cancelled = true;
      return new Promise<void>(() => {});
    } })) });
  await assert.rejects(() => client.request('/example'),
    (error: unknown) => error instanceof ApiError && error.code === 'request_timeout');
  assert.equal(cancelled, true);
});

test('binary downloads preserve Site/auth headers and enforce declared type and size', async () => {
  const client = new ApiClient({ baseUrl: 'https://example.test', sitePath: () => '/site', accessToken: () => 'token',
    transport: async (input, init) => {
      const request = new Request(input, init);
      assert.equal(request.headers.get('x-platform-site-path'), '/site');
      assert.equal(request.headers.get('authorization'), 'Bearer token');
      return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'application/pdf', 'content-length': '3' } });
    } });
  const result = await client.download('/api/v1/forms/f/attachments/a/content', { maximumBytes: 10, expectedBytes: 3, mimeType: 'application/pdf' });
  assert.deepEqual([...new Uint8Array(await result.arrayBuffer())], [1, 2, 3]);
  await assert.rejects(() => client.download('/x', { maximumBytes: 2, expectedBytes: 3, mimeType: 'application/pdf' }), /metadata is invalid/);
});
