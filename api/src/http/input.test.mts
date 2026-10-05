import assert from 'node:assert/strict';
import test from 'node:test';
import { InvalidRequestError, RequestBodyTooLargeError, readStrictJSONObject, readStrictMultipart } from './input.ts';

test('accepts one bounded object with exactly the declared fields', async () => {
  const value = await readStrictJSONObject(
    new Request('http://localhost', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"email":"member@example.com"}' }),
    ['email'],
    ['email'],
  );
  assert.deepEqual(value, { email: 'member@example.com' });
});

test('rejects malformed, incomplete, unknown, and oversized request bodies', async () => {
  for (const body of ['', '{}', '{"email":"a@b.test","extra":true}', '[]']) {
    await assert.rejects(
      readStrictJSONObject(
        new Request('http://localhost', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }),
        ['email'],
        ['email'],
      ),
      InvalidRequestError,
    );
  }

  await assert.rejects(
    readStrictJSONObject(
      new Request('http://localhost', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"email":"a@b.test"}' }),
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
      new Request('http://localhost', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, ...( { duplex: 'half' } as RequestInit) }),
      ['email'],
      ['email'],
      32,
    ),
    InvalidRequestError,
  );
});

test('rejects JSON carried by a simple cross-origin content type', async () => {
  await assert.rejects(
    readStrictJSONObject(
      new Request('http://localhost', {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: '{"email":"member@example.com"}',
      }),
      ['email'],
      ['email'],
    ),
    InvalidRequestError,
  );
});

function uploadBody() {
  const form = new FormData();
  form.set('file', new File([new Uint8Array([0, 255, 13, 10, 1])], 'sample.bin', { type: 'application/octet-stream' }));
  form.set('alt_text', 'বাংলা');
  return form;
}

test('multipart preserves binary files and Unicode fields across every boundary seam', async () => {
  const encoded = new Request('http://localhost', { method: 'POST', body: uploadBody() });
  const bytes = new Uint8Array(await encoded.arrayBuffer());
  for (const chunkSize of [1, 2, 11, bytes.length]) {
    let offset = 0;
    const stream = new ReadableStream<Uint8Array>({ pull(controller) {
      if (offset === bytes.length) { controller.close(); return; }
      controller.enqueue(bytes.subarray(offset, offset + chunkSize)); offset = Math.min(bytes.length, offset + chunkSize);
    } });
    const form = await readStrictMultipart(new Request('http://localhost', { method: 'POST',
      headers: { 'content-type': encoded.headers.get('content-type')!, 'content-length': String(bytes.length) },
      body: stream, ...({ duplex: 'half' } as RequestInit),
    }), ['file', 'alt_text'], ['file'], bytes.length);
    assert.equal(form.get('alt_text'), 'বাংলা');
    const file = form.get('file') as File;
    assert.equal(file.name, 'sample.bin');
    assert.deepEqual(new Uint8Array(await file.arrayBuffer()), new Uint8Array([0, 255, 13, 10, 1]));
  }
});

test('multipart rejects missing, unknown and duplicate fields without selecting the first duplicate', async () => {
  for (const variant of ['missing', 'unknown', 'duplicate']) {
    const form = uploadBody();
    if (variant === 'missing') form.delete('file');
    if (variant === 'unknown') { form.delete('alt_text'); form.set('unexpected', 'value'); }
    if (variant === 'duplicate') { form.delete('alt_text'); form.append('file', new File(['different'], 'other.txt')); }
    await assert.rejects(readStrictMultipart(new Request('http://localhost', { method: 'POST', body: form }),
      ['file', 'alt_text'], ['file'], 2048), InvalidRequestError);
  }
});

test('multipart accepts a quoted boundary with MIME parameters and rejects ambiguous boundaries', async () => {
  const encoded = new Request('http://localhost', { method: 'POST', body: uploadBody() });
  const bytes = new Uint8Array(await encoded.arrayBuffer());
  const boundary = encoded.headers.get('content-type')!.split('boundary=')[1]!;
  const form = await readStrictMultipart(new Request('http://localhost', { method: 'POST', body: bytes,
    headers: { 'content-type': `multipart/form-data; charset=UTF-8; boundary="${boundary}"; extra=value` },
  }), ['file', 'alt_text'], ['file'], bytes.length);
  assert.equal(form.get('alt_text'), 'বাংলা');
  await assert.rejects(readStrictMultipart(new Request('http://localhost', { method: 'POST', body: bytes,
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}; boundary=other` },
  }), ['file', 'alt_text'], ['file'], bytes.length), InvalidRequestError);
});

test('multipart bounds declared and chunked bytes and cancels an oversized source', async () => {
  await assert.rejects(readStrictMultipart(new Request('http://localhost', { method: 'POST', body: uploadBody(),
    headers: { 'content-length': '4096' } }), ['file', 'alt_text'], ['file'], 128), RequestBodyTooLargeError);
  let canceled = false;
  const stream = new ReadableStream<Uint8Array>({ pull(controller) { controller.enqueue(new Uint8Array(256)); }, cancel() { canceled = true; } });
  await assert.rejects(readStrictMultipart(new Request('http://localhost', { method: 'POST',
    headers: { 'content-type': 'multipart/form-data; boundary=bounded' }, body: stream, ...({ duplex: 'half' } as RequestInit),
  }), ['file'], ['file'], 128), RequestBodyTooLargeError);
  assert.equal(canceled, true);
});

test('multipart limits parts before parsing and cancels remaining input', async () => {
  let canceled = false;
  const chunk = Buffer.from('--bounded\r\nContent-Disposition: form-data; name="file"\r\n\r\nx\r\n');
  let count = 0;
  const stream = new ReadableStream<Uint8Array>({ pull(controller) { controller.enqueue(chunk); count++; }, cancel() { canceled = true; } });
  await assert.rejects(readStrictMultipart(new Request('http://localhost', { method: 'POST',
    headers: { 'content-type': 'multipart/form-data; boundary=bounded' }, body: stream, ...({ duplex: 'half' } as RequestInit),
  }), ['file'], ['file'], 4096), /too many parts/u);
  assert.equal(canceled, true);
  assert.ok(count <= 5);
});

test('multipart rejects malformed envelopes, false lengths and read failures', async () => {
  for (const length of ['+1', '9007199254740992', '0', '1', '2048']) {
    await assert.rejects(readStrictMultipart(new Request('http://localhost', { method: 'POST', body: uploadBody(),
      headers: { 'content-length': length } }), ['file', 'alt_text'], ['file'], 4096), InvalidRequestError);
  }
  for (const contentType of ['application/json', 'multipart/form-data', 'multipart/form-data; boundary=""']) {
    await assert.rejects(readStrictMultipart(new Request('http://localhost', { method: 'POST', body: 'broken',
      headers: { 'content-type': contentType } }), ['file'], ['file'], 4096), InvalidRequestError);
  }
  const stream = new ReadableStream<Uint8Array>({ pull(controller) { controller.error(new Error('Connection lost.')); } });
  await assert.rejects(readStrictMultipart(new Request('http://localhost', { method: 'POST',
    headers: { 'content-type': 'multipart/form-data; boundary=broken' }, body: stream, ...({ duplex: 'half' } as RequestInit),
  }), ['file'], ['file'], 4096), InvalidRequestError);
});

test('multipart cancellation releases a stalled source, including an inherited deadline', async () => {
  for (const timeout of [false, true]) {
    const abort = new AbortController();
    const signal = timeout ? AbortSignal.timeout(10) : abort.signal;
    let canceled = false;
    const stream = new ReadableStream<Uint8Array>({ cancel() { canceled = true; } });
    const pending = readStrictMultipart(new Request('http://localhost', { method: 'POST',
      headers: { 'content-type': 'multipart/form-data; boundary=bounded' }, body: stream, signal, ...({ duplex: 'half' } as RequestInit),
    }), ['file'], ['file'], 4096);
    // Keep the process alive while the native timeout signal (unref timer) fires.
    const keepAlive = setTimeout(() => {}, 1000);
    if (!timeout) abort.abort(new Error('Canceled.'));
    try { await assert.rejects(pending); assert.equal(canceled, true); }
    finally { clearTimeout(keepAlive); }
  }
});
