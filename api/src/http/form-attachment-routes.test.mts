import assert from 'node:assert/strict';
import test from 'node:test';
import { routePublicOperation } from './public-routes.ts';
import { routeAdminOperation } from './admin-routes.ts';
import { FormAttachmentCapacityError, FormAttachmentConflictError, FormAttachmentNotFoundError, FormAttachmentUnavailableError } from '@platform/forms/server/errors';
import type { FormsService } from '@platform/forms/server/service';
import { formAttachmentPolicy } from '@platform/forms/server/attachments';
import { AssetTooLargeError, InvalidAssetInputError, UnsupportedAssetError } from '../core/admin-assets-network/index.ts';

const tenant = { network_id: '1', network_name: 'Network', site_id: '2', site_name: 'Site', site_icon_url: null, url: 'http://localhost', scope: 'site' as const, status: 'public' as const, origin: 'http://localhost', path_prefix: '/' };
const paths = { formId: '11', attachmentId: '01900000-0000-7000-8000-000000000001' };
const attachment = { id: paths.attachmentId, form_id: '11', field_key: 'document', occurrence_path: [], file_name: 'résumé.txt', mime_type: 'text/plain', size_bytes: 5, state: 'ready' as const, expires_at: '2026-10-31T00:00:00.000Z', content_url: `/api/v1/forms/11/attachments/${paths.attachmentId}/content` };
function services(forms: Partial<Pick<FormsService, 'uploadAttachment' | 'getAttachment' | 'discardAttachment' | 'attachmentContent'>>, authenticated = true) {
  return { authentication: { session: async () => ({ authenticated, user: { id: '3', platform_admin: false, network_member: true } }) }, forms } as never;
}
function body() {
  const form = new FormData();
  form.set('revision', 'A'.repeat(43)); form.set('field_key', 'document'); form.set('occurrence_path', '[]');
  form.set('file', new File(['hello'], 'résumé.txt', { type: 'text/plain' })); return form;
}
function request(form = body(), options: RequestInit = {}) {
  return new Request(`http://localhost/api/v1/forms/11/attachments/${paths.attachmentId}`, { method: 'POST', body: form, ...options });
}

test('private upload passes exact command, scope, field occurrence and bounded bytes', async () => {
  const input = request();
  const response = await routePublicOperation('uploadFormAttachment', input, tenant, services({ uploadAttachment: async (scope, actor, formId, id, value, signal) => {
    assert.equal(scope, tenant); assert.equal(actor.userId, '3'); assert.equal(formId, '11'); assert.equal(id, paths.attachmentId); assert.equal(signal, input.signal);
    assert.deepEqual(value, { revision: 'A'.repeat(43), field_key: 'document', occurrence_path: [], file_name: 'résumé.txt', declared_type: 'text/plain', content: Buffer.from('hello') }); return attachment;
  } }), paths);
  assert.equal(response.status, 201); assert.equal(response.headers.get('cache-control'), 'no-store'); assert.deepEqual(await response.json(), attachment);
});

test('attachment authentication precedes multipart body consumption', async () => {
  const input = request();
  const response = await routePublicOperation('uploadFormAttachment', input, tenant, services({ uploadAttachment: async () => { throw new Error('must not mutate'); } }, false), paths);
  assert.equal(response.status, 401); assert.equal(input.bodyUsed, false);
});

test('invalid attachment envelopes never reach storage and oversized ingress returns 413', async () => {
  for (const variant of ['duplicate', 'unknown', 'missing', 'file-as-text', 'path-as-file', 'path-invalid', 'path-object', 'path-number', 'too-many', 'empty', 'query']) {
    const form = body();
    if (variant === 'duplicate') form.append('field_key', 'other');
    if (variant === 'unknown') form.set('extra', 'value');
    if (variant === 'missing') form.delete('revision');
    if (variant === 'file-as-text') form.set('file', 'file');
    if (variant === 'path-as-file') form.set('occurrence_path', new File(['[]'], 'path.txt'));
    if (variant === 'path-invalid') form.set('occurrence_path', '[');
    if (variant === 'path-object') form.set('occurrence_path', '{}');
    if (variant === 'path-number') form.set('occurrence_path', '[1]');
    if (variant === 'too-many') form.set('occurrence_path', '["a","b","c","d","e"]');
    if (variant === 'empty') form.set('file', new File([], 'empty.txt'));
    const input = variant === 'query' ? new Request('http://localhost/?extra=1', { method: 'POST', body: form }) : request(form);
    const response = await routePublicOperation('uploadFormAttachment', input, tenant, services({ uploadAttachment: async () => { throw new Error('must not mutate'); } }), paths);
    assert.equal(response.status, 400, variant);
  }
  const response = await routePublicOperation('uploadFormAttachment', request(body(), { headers: { 'content-length': String(formAttachmentPolicy.maximumFileBytes + 16385) } }), tenant, services({ uploadAttachment: async () => { throw new Error('must not mutate'); } }), paths);
  assert.equal(response.status, 413);
});

test('private attachment lifecycle and storage errors retain actionable status codes', async () => {
  for (const [error, status, code] of [
    [new FormAttachmentNotFoundError(), 404, 'form_attachment_not_found'],
    [new FormAttachmentConflictError(), 409, 'form_attachment_conflict'],
    [new FormAttachmentCapacityError(), 409, 'form_attachment_capacity'],
    [new FormAttachmentUnavailableError(), 503, 'form_attachment_unavailable'],
    [new AssetTooLargeError(), 413, 'form_attachment_too_large'],
    [new UnsupportedAssetError(), 415, 'form_attachment_type_unsupported'],
    [new InvalidAssetInputError(), 400, 'invalid_request'],
  ] as const) {
    const response = await routePublicOperation('uploadFormAttachment', request(), tenant, services({ uploadAttachment: async () => { throw error; } }), paths);
    assert.equal(response.status, status); assert.equal((await response.json() as { error: { code: string } }).error.code, code);
  }
});

test('metadata recovers staged commands and discard returns an empty 204', async () => {
  const metadata = await routePublicOperation('getFormAttachment', new Request('http://localhost'), tenant, services({ getAttachment: async () => ({ ...attachment, state: 'staged' }) }), paths);
  assert.equal(metadata.status, 200); assert.equal((await metadata.json() as { state: string }).state, 'staged');
  let discarded = false;
  const response = await routePublicOperation('discardFormAttachment', new Request('http://localhost', { method: 'DELETE' }), tenant, services({ discardAttachment: async (_scope, actor, formId, id) => { assert.equal(actor.userId, '3'); assert.equal(formId, '11'); assert.equal(id, paths.attachmentId); discarded = true; } }), paths);
  assert.equal(discarded, true); assert.equal(response.status, 204); assert.equal(await response.text(), '');
});

test('owner and admin downloads force private no-store attachment disposition and scoped service authorization', async () => {
  for (const administrative of [false, true]) {
    const runtime = services({ attachmentContent: async (_scope, actor, formId, id, admin = false) => {
      assert.equal(actor.userId, '3'); assert.equal(formId, '11'); assert.equal(id, paths.attachmentId); assert.equal(admin, administrative); return { attachment, body: Buffer.from('hello') };
    } });
    const response = administrative
      ? await routeAdminOperation('getAdminFormAttachmentContent', new Request('http://localhost'), tenant, paths, runtime)
      : await routePublicOperation('getFormAttachmentContent', new Request('http://localhost'), tenant, runtime, paths);
    assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff'); assert.equal(response.headers.get('content-length'), '5');
    assert.match(response.headers.get('content-disposition') ?? '', /^attachment;.*r%C3%A9sum%C3%A9.txt$/u); assert.equal(await response.text(), 'hello');
  }
});

test('cancelled uploads cannot reach storage', async () => {
  const controller = new AbortController(); controller.abort();
  const original = console.error; console.error = () => {};
  try {
    const response = await routePublicOperation('uploadFormAttachment', request(body(), { signal: controller.signal }), tenant, services({ uploadAttachment: async () => { throw new Error('must not mutate'); } }), paths);
    assert.equal(response.status, 503);
  } finally { console.error = original; }
});
