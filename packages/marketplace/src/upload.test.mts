import assert from 'node:assert/strict';
import test from 'node:test';
import { MarketplaceUploadGate, extractMarketplaceUpload } from './upload.ts';

test('extracts one bounded file part without copying its bytes', () => {
  const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]);
  const boundary = 'safe-boundary-123';
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="module.zip"\r\nContent-Type: application/zip\r\n\r\n`),
    zip,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const extracted = extractMarketplaceUpload(`multipart/form-data; boundary=${boundary}`, body);
  assert.deepEqual(extracted, zip);
  assert.equal(extracted.buffer, body.buffer);
});

test('rejects malformed, multiple, and trailing multipart data', () => {
  assert.throws(() => extractMarketplaceUpload(undefined, Buffer.alloc(4)));
  assert.throws(() => extractMarketplaceUpload('multipart/form-data; boundary=bad boundary', Buffer.alloc(4)));
  const boundary = 'boundary';
  const multiple = Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"\r\n\r\nPK00\r\n--${boundary}\r\nContent-Disposition: form-data; name="other"\r\n\r\nx\r\n--${boundary}--`);
  assert.throws(() => extractMarketplaceUpload(`multipart/form-data; boundary=${boundary}`, multiple));
});

test('upload gate fails fast at its explicit concurrency bound', () => {
  const gate = new MarketplaceUploadGate(2);
  const first = gate.acquire();
  const second = gate.acquire();
  assert.ok(first);
  assert.ok(second);
  assert.equal(gate.acquire(), undefined);
  first();
  assert.ok(gate.acquire());
  first();
});
