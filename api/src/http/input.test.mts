import assert from 'node:assert/strict';
import test from 'node:test';
import { InvalidRequestError, readStrictJSONObject } from './input.ts';

test('accepts one bounded object with exactly the declared fields', async () => {
  const value = await readStrictJSONObject(
    new Request('http://localhost', { method: 'POST', body: '{"email":"member@example.com"}' }),
    ['email'],
    ['email'],
  );
  assert.deepEqual(value, { email: 'member@example.com' });
});

test('rejects malformed, incomplete, unknown, and oversized request bodies', async () => {
  for (const body of ['', '{}', '{"email":"a@b.test","extra":true}', '[]']) {
    await assert.rejects(
      readStrictJSONObject(
        new Request('http://localhost', { method: 'POST', body }),
        ['email'],
        ['email'],
      ),
      InvalidRequestError,
    );
  }

  await assert.rejects(
    readStrictJSONObject(
      new Request('http://localhost', { method: 'POST', body: '{"email":"a@b.test"}' }),
      ['email'],
      ['email'],
      4,
    ),
    InvalidRequestError,
  );
});

test('bounds a chunked body before materializing the complete payload', async () => {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('{"email":"'));
      controller.enqueue(new TextEncoder().encode('x'.repeat(128)));
      controller.close();
    },
  });
  await assert.rejects(
    readStrictJSONObject(
      new Request('http://localhost', { method: 'POST', body, ...( { duplex: 'half' } as RequestInit) }),
      ['email'],
      ['email'],
      32,
    ),
    InvalidRequestError,
  );
});
