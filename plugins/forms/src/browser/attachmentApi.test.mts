import assert from 'node:assert/strict';
import test from 'node:test';
import { createFormCreationCommandKey } from '@platform/api-client/form-creation-command';
import { formAttachmentPolicy } from '@platform/api-client/form-attachment-policy';
import { FormApiError, getFormAttachment, uploadFormAttachment, discardFormAttachment } from './api.ts';

test('private attachment transport preserves multipart occurrence/replay identity and rejects unsafe or partial metadata', async () => {
  const previous = globalThis.fetch;
  const id = createFormCreationCommandKey();
  const path = `/api/v1/forms/7/attachments/${id}`;
  const attachment = { id, form_id: '7', field_key: 'proof', occurrence_path: ['550e8400-e29b-41d4-a716-446655440000'], file_name: 'Proof.txt', mime_type: 'text/plain', size_bytes: 5, state: 'ready', expires_at: new Date(Date.now() + formAttachmentPolicy.lifetimeMs).toISOString(), content_url: `${path}/content` };
  let reply: unknown = attachment;
  globalThis.fetch = async (url, init) => {
    assert.equal(String(url), path);
    assert.equal(init?.credentials, 'include');
    if (init?.method === 'POST') {
      assert.ok(init.body instanceof FormData);
      assert.equal(new Headers(init.headers).has('Content-Type'), false);
      assert.equal(init.body.get('revision'), 'A'.repeat(43));
      assert.equal(init.body.get('field_key'), 'proof');
      assert.equal(init.body.get('occurrence_path'), JSON.stringify(attachment.occurrence_path));
      const file = init.body.get('file');
      assert.ok(file instanceof File);
      assert.equal(await file.text(), 'proof');
    }
    if (init?.method === 'DELETE') return new Response(null, { status: 204 });
    return new Response(JSON.stringify(reply), { headers: { 'Content-Type': 'application/json' } });
  };
  try {
    assert.deepEqual(await uploadFormAttachment('7', id, { revision: 'A'.repeat(43), field_key: 'proof', occurrence_path: attachment.occurrence_path, file: new File(['proof'], 'Proof.txt', { type: 'text/plain' }) }), attachment);
    assert.deepEqual(await getFormAttachment('7', id), attachment);
    await discardFormAttachment('7', id);
    for (const patch of [{ form_id: '8' }, { id: 'foreign' }, { content_url: 'https://external.invalid/file' }, { file_name: '' }, { size_bytes: formAttachmentPolicy.maximumFileBytes + 1 }, { occurrence_path: null }, { expires_at: '' }, { state: 'purged' }]) {
      reply = { ...attachment, ...patch };
      await assert.rejects(getFormAttachment('7', id), (error: unknown) => error instanceof FormApiError && error.code === 'invalid_response');
    }
  } finally { globalThis.fetch = previous; }
});
