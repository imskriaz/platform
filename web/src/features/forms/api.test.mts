import assert from 'node:assert/strict';
import test from 'node:test';
import { duplicateForm, FormApiError, getFormReceipt, submitForm } from './api';

test('receipt transport is owner lookup only, preserves identity and rejects incomplete or unsafe confirmations', async () => {
  const original = globalThis.fetch;
  const key = '550e8400-e29b-41d4-a716-446655440001';
  const receipt = { form_id: '7', submission_key: key, submitted_at: '2026-10-05T01:00:00Z', replayed: true, confirmation: { type: 'message', message: 'Accepted' } };
  let response: unknown = receipt;
  const requests: { url: string; method: string; signal?: AbortSignal | null }[] = [];
  globalThis.fetch = async (url, init) => {
    requests.push({ url: String(url), method: init?.method ?? 'GET', signal: init?.signal });
    return new Response(JSON.stringify(response), { headers: { 'Content-Type': 'application/json' } });
  };
  try {
    assert.deepEqual(await getFormReceipt('7', key), receipt);
    assert.equal(requests[0]!.url, `/api/v1/forms/7/receipts/${key}`);
    assert.equal(requests[0]!.method, 'GET');
    const controller = new AbortController();
    assert.deepEqual(await submitForm('7', { revision: 'revision', answers: [] }, key, undefined, undefined, controller.signal), receipt);
    assert.equal(requests[1]!.method, 'POST');
    assert.ok(requests[1]!.signal);
    for (const invalid of [null, { ...receipt, confirmation: undefined }, { ...receipt, form_id: '8' }, { ...receipt, submission_key: 'other' },
      { ...receipt, confirmation: { type: 'redirect', message: 'Unsafe', url: 'javascript:alert(1)' } },
      { ...receipt, confirmation: { type: 'page', message: 'Unsafe', page: '/\\evil.test' } }]) {
      response = invalid;
      await assert.rejects(getFormReceipt('7', key), (error: unknown) => error instanceof FormApiError && error.code === 'invalid_response');
    }
  } finally { globalThis.fetch = original; }
});

test('atomic copy transport preserves command identity and rejects partial replies', async () => {
  const original = globalThis.fetch;
  const commandKey = '019abcde-0000-7000-8000-000000000000';
  const form = { id: '8', revision: 'A_-'.repeat(14) + 'A', status: 'draft', name: 'Copy', schema: { groups: [] } };
  let reply: unknown = form;
  const controller = new AbortController();
  globalThis.fetch = async (url, init) => {
    assert.equal(String(url), '/api/v1/admin/forms/7/duplicate');
    assert.equal(init?.method, 'POST');
    assert.deepEqual(JSON.parse(String(init?.body)), { command_key: commandKey });
    assert.ok(init?.signal);
    return new Response(JSON.stringify(reply), { headers: { 'Content-Type': 'application/json' } });
  };
  try {
    assert.deepEqual(await duplicateForm('7', commandKey, controller.signal), form);
    for (const invalid of [null, {}, { ...form, id: '7' }, { ...form, revision: undefined }, { ...form, schema: null }]) {
      reply = invalid;
      await assert.rejects(duplicateForm('7', commandKey, controller.signal), (error: unknown) => error instanceof FormApiError && error.code === 'invalid_response');
    }
  } finally { globalThis.fetch = original; }
});
