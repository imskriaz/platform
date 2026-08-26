import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiClient, ApiError } from './index.ts';

test('keeps the request timeout active while consuming the response body', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => new Response(new ReadableStream({
    start(controller) {
      init?.signal?.addEventListener('abort', () => controller.error(new Error('aborted')), { once: true });
    },
  }))) as typeof fetch;
  try {
    const client = new ApiClient({ baseUrl: 'https://api.example', requestTimeoutMs: 10 });
    await assert.rejects(
      client.request('/slow'),
      (error: unknown) => error instanceof ApiError && error.code === 'request_timeout',
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('cancels an oversized response without trusting Content-Length', async () => {
  const originalFetch = globalThis.fetch;
  const fourMegabytes = new Uint8Array(4 * 1024 * 1024);
  let pulls = 0;
  let cancelled = false;
  globalThis.fetch = (async () => new Response(new ReadableStream({
    pull(controller) {
      pulls += 1;
      controller.enqueue(fourMegabytes);
    },
    cancel() { cancelled = true; },
  }))) as typeof fetch;
  try {
    const client = new ApiClient({ baseUrl: 'https://api.example', requestTimeoutMs: 1_000 });
    await assert.rejects(
      client.request('/oversized'),
      (error: unknown) => error instanceof ApiError && error.code === 'invalid_response',
    );
    assert.ok(pulls >= 3 && pulls <= 4, `expected a bounded stream read, received ${pulls} chunks`);
    assert.equal(cancelled, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('preserves structured API errors after bounded parsing', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => Response.json(
    { error: { code: 'revision_conflict', message: 'Refresh and try again.' } },
    { status: 409 },
  )) as typeof fetch;
  try {
    const client = new ApiClient({ baseUrl: 'https://api.example' });
    await assert.rejects(
      client.request('/conflict'),
      (error: unknown) => error instanceof ApiError
        && error.status === 409
        && error.code === 'revision_conflict'
        && error.message === 'Refresh and try again.',
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
