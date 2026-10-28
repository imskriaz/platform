import assert from 'node:assert/strict';
import test from 'node:test';
import { exportFormSubmissions, FormApiError } from './api.ts';

const header = 'Submission key,Submitted at,Submitted by,Field,Occurrence,Value\r\n';

test('Entries export uses one scoped filtered request and rejects partial snapshots', async () => {
  const original = globalThis.fetch;
  let response: unknown = { csv: header + 'entry,2026-10-04T09:00:00Z,,,,\r\n', submission_count: 1 };
  const requests: string[] = [];
  globalThis.fetch = async (url) => { requests.push(String(url)); return Response.json(response); };
  try {
    const value = await exportFormSubmissions('7', 'member & other');
    assert.equal(value.submission_count, 1);
    assert.deepEqual(requests, ['/api/v1/admin/forms/7/submissions/export?search=member+%26+other']);
    for (const invalid of [null, {}, { csv: 'truncated', submission_count: 1 }, { csv: header, submission_count: 1 }, { csv: header + 'data', submission_count: 0 }, { csv: header, submission_count: 5001 }]) {
      response = invalid;
      await assert.rejects(exportFormSubmissions('7'), FormApiError);
    }
    const controller = new AbortController(); controller.abort();
    const before = requests.length;
    await assert.rejects(exportFormSubmissions('7', undefined, controller.signal));
    assert.equal(requests.length, before);
  } finally { globalThis.fetch = original; }
});
