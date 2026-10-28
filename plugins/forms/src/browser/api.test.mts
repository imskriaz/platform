import assert from 'node:assert/strict';
import test from 'node:test';
import { listFormDrafts } from './api.ts';

test('partial-entry summaries reject incomplete and duplicate replies', async () => {
  const original = globalThis.fetch;
  const item = { id: '9', owner_user_id: '101', revision: 'A'.repeat(43), answer_count: 2, expires_at: '2026-10-31T00:00:00Z', updated_at: '2026-10-01T00:00:00Z' };
  let response: unknown = { items: [item], page: { limit: 20, offset: 0, total: 1 } };
  globalThis.fetch = async () => new Response(JSON.stringify(response), { headers: { 'Content-Type': 'application/json' } });
  try {
    assert.deepEqual(await listFormDrafts('7', { limit: 20, offset: 0 }), response);
    for (const invalid of [null, {}, { items: [item], page: {} }, { items: [item, item], page: { limit: 20, offset: 0, total: 2 } }, { items: [{ ...item, answer_count: 501 }], page: { limit: 20, offset: 0, total: 1 } }]) {
      response = invalid;
      await assert.rejects(listFormDrafts('7', { limit: 20, offset: 0 }), FormApiError);
    }
  } finally { globalThis.fetch = original; }
});
import { createForm, deleteFormTemplate, duplicateForm, FormApiError, getAdminForm, getAdminFormCreation, getFormDraft, getFormReceipt, submitForm, listFormTemplates, getPublicForm, saveFormTemplate, updateForm, saveFormDraft, deleteOwnFormDraft } from './api.ts';

test('progress save validates receipts and owner withdrawal sends secrets only in headers', async () => {
  const original = globalThis.fetch;
  const token = '1760000000000.550e8400-e29b-41d4-a716-446655440000'; const revision = 'A'.repeat(43); const version = 'B'.repeat(43);
  let response: unknown = { form_id: '7', draft_key: token, revision, version, saved_at: new Date().toISOString(), expires_at: new Date(Date.now() + 86_400_000).toISOString(), locked_occurrences: [{ field_key: 'name', occurrence_path: [] }] };
  let deleting = false;
  globalThis.fetch = async (url, init) => {
    assert.equal(String(url), '/api/v1/forms/7/draft'); assert.ok(!String(url).includes(token));
    const headers = new Headers(init?.headers); assert.equal(headers.get('x-form-draft-token'), token); assert.equal(headers.get('x-form-draft-version'), version);
    if (deleting) { assert.equal(init?.method, 'DELETE'); assert.equal(init?.body, undefined); return new Response(null, { status: 204 }); }
    return Response.json(response);
  };
  try {
    assert.equal((await saveFormDraft('7', { revision, answers: [] }, token, version)).version, version);
    const valid = response as Record<string, unknown>;
    for (const invalid of [null, { ...valid, version: '' }, { ...valid, draft_key: 'foreign' }, { ...valid, form_id: '8' }, { ...valid, locked_occurrences: [{ field_key: 'name', occurrence_path: ['not-a-uuid'] }] }]) {
      response = invalid; await assert.rejects(saveFormDraft('7', { revision, answers: [] }, token, version), FormApiError);
    }
    deleting = true; await deleteOwnFormDraft('7', token, version); await deleteOwnFormDraft('7', token, version);
  } finally { globalThis.fetch = original; }
});

test('admin reads and save receipts reject complete foreign identities and partial definitions', async () => {
  const original = globalThis.fetch;
  const form = { id: '8', revision: 'A'.repeat(43), status: 'draft' as const, name: 'Owned form', description: '', submit_label: 'Submit', confirmation_message: 'Thank you', save_and_continue: false, opens_at: null, closes_at: null, response_limit: null, retention_days: null, view_count: 0, submission_count: 0, created_at: '2026-10-05T01:00:00Z', updated_at: '2026-10-05T01:00:00Z', schema: { context_key: 'form' as const, schema_key: 'form-8', revision: 'A'.repeat(43), groups: [] } };
  const input = { revision: form.revision, status: form.status, name: form.name, description: form.description, submit_label: form.submit_label,
    confirmation_message: form.confirmation_message, save_and_continue: form.save_and_continue, opens_at: form.opens_at, closes_at: form.closes_at,
    response_limit: form.response_limit, retention_days: form.retention_days, schema: form.schema };
  let reply: unknown = form;
  const methods: string[] = [];
  globalThis.fetch = async (url, init) => {
    assert.equal(String(url), '/api/v1/admin/forms/8');
    methods.push(init?.method ?? 'GET');
    return Response.json(reply);
  };
  try {
    assert.deepEqual(await getAdminForm('8'), form);
    assert.deepEqual(await updateForm('8', input), form);
    assert.deepEqual(methods, ['GET', 'PUT']);
    for (const invalid of [null, { ...form, id: '9' }, { ...form, revision: undefined }, { ...form, schema: {} }]) {
      reply = invalid;
      for (const read of [() => getAdminForm('8'), () => updateForm('8', input)]) {
        await assert.rejects(read, (error: unknown) => error instanceof FormApiError && error.code === 'invalid_response');
      }
    }
  } finally { globalThis.fetch = original; }
});

test('template inventory is bounded, read-only and rejects partial or duplicate replies', async () => {
  const original = globalThis.fetch;
  const item = { key: 'contact-v1', label: 'Contact', description: 'Collect inquiries.', field_count: 3 };
  let response: unknown = { items: [item] };
  globalThis.fetch = async (url, init) => {
    assert.equal(String(url), '/api/v1/admin/forms/templates');
    assert.equal(init?.method ?? 'GET', 'GET');
    return new Response(JSON.stringify(response), { headers: { 'Content-Type': 'application/json' } });
  };
  try {
    assert.deepEqual(await listFormTemplates(), response);
    for (const invalid of [null, {}, { items: [item, item] }, { items: [null] }, { items: [{ ...item, key: '../contact' }] }, { items: [{ ...item, key: 'unknown-v1' }] },
      { items: [{ ...item, field_count: -1 }] }, { items: [{ ...item, description: undefined }] }]) {
      response = invalid;
      await assert.rejects(listFormTemplates(), (error: unknown) => error instanceof FormApiError && error.code === 'invalid_response');
    }
  } finally { globalThis.fetch = original; }
});

test('template transport accepts owner templates and preserves the validated schema', async () => {
  const original = globalThis.fetch;
  const key = 'user-550e8400-e29b-41d4-a716-446655440000';
  const response = { key, label: 'Saved', description: 'Reusable', field_count: 1, custom: true };
  globalThis.fetch = async (url, init) => {
    assert.equal(String(url), '/api/v1/admin/forms/templates');
    assert.equal(init?.method, 'POST');
    return new Response(JSON.stringify(response), { headers: { 'Content-Type': 'application/json' } });
  };
  try {
    assert.deepEqual(await saveFormTemplate({ name: 'Saved', description: 'Reusable', schema: { context_key: 'form', schema_key: 'saved', revision: 'A'.repeat(43), groups: [] } }), response);
  } finally { globalThis.fetch = original; }
});

test('template deletion forwards cancellation and rejects unconfirmed replies without replaying', async () => {
  const original = globalThis.fetch;
  const controller = new AbortController();
  let response: unknown = { deleted: true };
  let calls = 0;
  let started!: () => void;
  const dispatched = new Promise<void>(resolve => { started = resolve; });
  let signal: AbortSignal | null | undefined;
  globalThis.fetch = async (url, init) => {
    calls++;
    assert.equal(String(url), '/api/v1/admin/forms/templates/user-550e8400-e29b-41d4-a716-446655440000');
    assert.equal(init?.method, 'DELETE');
    signal = init?.signal;
    assert.ok(signal);
    if (response === 'pending') {
      started();
      return new Promise<Response>((_resolve, reject) => signal!.addEventListener('abort', () => reject(new Error('Cancelled')), { once: true }));
    }
    return Response.json(response);
  };
  try {
    assert.deepEqual(await deleteFormTemplate('user-550e8400-e29b-41d4-a716-446655440000', controller.signal), { deleted: true });
    for (const invalid of [null, {}, { deleted: false }]) {
      response = invalid;
      await assert.rejects(deleteFormTemplate('user-550e8400-e29b-41d4-a716-446655440000', controller.signal), error => error instanceof FormApiError && error.code === 'invalid_response');
    }
    assert.equal(calls, 4);
    response = 'pending';
    const pending = deleteFormTemplate('user-550e8400-e29b-41d4-a716-446655440000', controller.signal);
    await dispatched;
    controller.abort();
    await assert.rejects(pending, error => error instanceof FormApiError && error.code === 'request_cancelled');
    assert.equal(signal?.aborted, true); assert.equal(calls, 5);
  } finally { controller.abort(); globalThis.fetch = original; }
});

test('draft recovery transport requires current revision and bounded omission metadata', async () => {
  const original = globalThis.fetch;
  let response: unknown = { form_id: '7', version: 'A'.repeat(43), revision: 'B'.repeat(43), current_revision: 'C'.repeat(43), omitted_answer_count: 0, answers: [], expires_at: '2026-10-31T00:00:00Z', updated_at: '2026-10-01T00:00:00Z' };
  globalThis.fetch = async () => new Response(JSON.stringify(response), { headers: { 'Content-Type': 'application/json' } });
  try {
    assert.equal((await getFormDraft('7', 'draft-token')).current_revision, 'C'.repeat(43));
    for (const invalid of [{ ...(response as Record<string, unknown>), current_revision: '' }, { ...(response as Record<string, unknown>), omitted_answer_count: -1 }, { ...(response as Record<string, unknown>), omitted_answer_count: 501 }, { ...(response as Record<string, unknown>), answers: null }]) {
      response = invalid;
      await assert.rejects(getFormDraft('7', 'draft-token'), (error: unknown) => error instanceof FormApiError && error.code === 'invalid_response');
    }
  } finally { globalThis.fetch = original; }
});

test('public definitions require explicit scheduling policy and a derived availability reason', async () => {
  const original = globalThis.fetch;
  const form = { id: '8', revision: 'A'.repeat(43), status: 'published', name: 'Form', description: '', submit_label: 'Submit', confirmation_message: 'Thank you', save_and_continue: true, opens_at: null, closes_at: null, response_limit: 1, retention_days: null, view_count: 0, submission_count: 0, created_at: '2026-10-05T01:00:00Z', updated_at: '2026-10-05T01:00:00Z', schema: { context_key: 'form', schema_key: 'form-8', revision: 'A'.repeat(43), groups: [] } };
  let reply: unknown;
  globalThis.fetch = async (_url, init) => {
    assert.equal(init?.method ?? 'GET', 'GET');
    return new Response(JSON.stringify(reply), { headers: { 'Content-Type': 'application/json' } });
  };
  try {
    for (const availability of ['open', 'not_open', 'closed', 'limit_reached']) {
      reply = { ...form, availability };
      assert.deepEqual(await getPublicForm('8'), reply);
    }
    reply = { ...form, availability: 'open', confirmations: [{ key: 'private-rule', name: 'Private', match: 'all', conditions: [{ field_key: 'hidden', operator: 'equals', value: 'yes' }], confirmation: { type: 'message', message: 'Received' } }] };
    assert.deepEqual(await getPublicForm('8'), reply);
    for (const patch of [{ availability: undefined }, { availability: 'unknown' }, { opens_at: undefined }, { closes_at: undefined }, { response_limit: undefined }, { response_limit: -1 }]) {
      reply = { ...form, availability: 'open', ...patch };
      await assert.rejects(getPublicForm('8'), (error: unknown) => error instanceof FormApiError && error.code === 'invalid_response');
    }
  } finally { globalThis.fetch = original; }
});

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
  const form = { id: '8', revision: 'A_-'.repeat(14) + 'A', status: 'draft', name: 'Copy', description: '', submit_label: 'Submit', confirmation_message: 'Thank you', save_and_continue: false, opens_at: null, closes_at: null, response_limit: null, retention_days: null, view_count: 0, submission_count: 0, created_at: '2026-10-05T01:00:00Z', updated_at: '2026-10-05T01:00:00Z', schema: { context_key: 'form', schema_key: 'form-8', revision: 'A'.repeat(43), groups: [] } };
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
    for (const invalid of [null, {}, { ...form, id: '7' }, { ...form, revision: undefined }, { ...form, schema: null }, { ...form, submit_label: undefined }, { ...form, confirmation_message: undefined }]) {
      reply = invalid;
      await assert.rejects(duplicateForm('7', commandKey, controller.signal), (error: unknown) => error instanceof FormApiError && error.code === 'invalid_response');
    }
  } finally { globalThis.fetch = original; }
});

test('creation transport uses one command and read-only recovery, retaining partial replies as uncertain', async () => {
  const original = globalThis.fetch;
  const commandKey = '019abcde-0000-7000-8000-000000000000';
  const form = { id: '8', revision: 'A'.repeat(43), status: 'draft', name: 'New form', description: '', submit_label: 'Submit', confirmation_message: 'Thank you', save_and_continue: false, opens_at: null, closes_at: null, response_limit: null, retention_days: null, view_count: 0, submission_count: 0, created_at: '2026-10-05T01:00:00Z', updated_at: '2026-10-05T01:00:00Z', schema: { context_key: 'form', schema_key: 'form-8', revision: 'A'.repeat(43), groups: [] } };
  let reply: unknown = form;
  const requests: { url: string; method: string; body: unknown }[] = [];
  const controller = new AbortController();
  globalThis.fetch = async (url, init) => {
    requests.push({ url: String(url), method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : null });
    assert.ok(init?.signal);
    return new Response(JSON.stringify(reply), { status: init?.method === 'POST' ? 201 : 200, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    assert.deepEqual(await createForm({ command_key: commandKey, name: 'New form' }, controller.signal), form);
    assert.deepEqual(await getAdminFormCreation(commandKey, controller.signal), form);
    assert.deepEqual(requests, [
      { url: '/api/v1/admin/forms', method: 'POST', body: { command_key: commandKey, name: 'New form' } },
      { url: `/api/v1/admin/forms/creations/${commandKey}`, method: 'GET', body: null },
    ]);
    for (const invalid of [null, {}, { ...form, id: '0' }, { ...form, revision: '' }, { ...form, schema: {} }, { ...form, description: undefined }, { ...form, confirmations: [{ key: 'bad' }] }, { ...form, notifications: [{}] }, { ...form, schema: { ...form.schema, groups: [{}] } }]) {
      reply = invalid;
      await assert.rejects(createForm({ command_key: commandKey, name: 'New form' }, controller.signal), (error: unknown) => error instanceof FormApiError && error.code === 'invalid_response');
      await assert.rejects(getAdminFormCreation(commandKey, controller.signal), (error: unknown) => error instanceof FormApiError && error.code === 'invalid_response');
    }
  } finally { globalThis.fetch = original; }
});
