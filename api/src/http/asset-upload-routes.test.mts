import assert from 'node:assert/strict';
import test from 'node:test';
import type { TenantContext } from '../core/tenancy/resolver.ts';
import { MAX_ASSET_BYTES, AssetContentUnavailableError } from '../core/admin-assets-network/index.ts';
import { routeAdminOperation } from './admin-routes.ts';

const tenant: TenantContext = {
  network_id: '1', network_name: 'Network', site_id: '2', site_name: 'Site', site_icon_url: null,
  url: 'http://localhost', scope: 'site', status: 'public', origin: 'http://localhost', path_prefix: '/',
};
function form() {
  const body = new FormData();
  body.set('file', new File(['hello'], 'sample.txt', { type: 'text/plain' }));
  body.set('alt_text', '');
  return body;
}
function request(body = form(), headers?: HeadersInit) {
  return new Request('http://localhost/api/v1/admin/assets', { method: 'POST', body, headers });
}
function runtime(upload: (...args: unknown[]) => Promise<unknown>, allowed = true, authenticated = true) {
  return {
    authentication: { session: async () => ({ authenticated, user: { id: '3', platform_admin: false, network_member: true } }) },
    authorization: { allowed: async (_actor: unknown, scope: unknown, key: string, action: string) => {
      assert.deepEqual(scope, { scopeType: 'site', networkId: '1', siteId: '2' });
      assert.equal(key, 'core.assets'); assert.equal(action, 'upload'); return allowed;
    } },
    assets: { upload },
  } as never;
}

test('authorized multipart upload passes exact bytes and trusted scope to existing storage', async () => {
  let mutations = 0;
  const response = await routeAdminOperation('uploadAdminAsset', request(), tenant, {}, runtime(async (scope, actor, input) => {
    mutations++;
    assert.equal(scope, tenant);
    assert.deepEqual(actor, { userId: '3', platformAdmin: false, networkAdmin: false, siteAdmin: true });
    assert.deepEqual(input, { file_name: 'sample.txt', declared_type: 'text/plain', alt_text: '', content: Buffer.from('hello') });
    return { id: '7', file_name: 'sample.txt', object_key: 'private-storage-key', checksum_sha256: 'private-checksum' };
  }));
  assert.equal(response.status, 201);
  assert.equal(mutations, 1);
  assert.deepEqual(await response.json(), { id: '7', file_name: 'sample.txt' });
});

test('authentication and upload capability reject before consuming multipart input', async () => {
  for (const [authenticated, allowed, status] of [[false, true, 401], [true, false, 403]] as const) {
    const input = request();
    const response = await routeAdminOperation('uploadAdminAsset', input, tenant, {}, runtime(async () => { throw new Error('must not mutate'); }, allowed, authenticated));
    assert.equal(response.status, status);
    assert.equal(input.bodyUsed, false);
  }
});

test('invalid multipart inputs reject before any storage mutation', async () => {
  for (const variant of ['duplicate-file', 'duplicate-alt', 'unknown', 'missing', 'empty', 'text-file', 'file-alt']) {
    const body = form();
    if (variant === 'duplicate-file') body.append('file', new File(['different'], 'other.txt'));
    if (variant === 'duplicate-alt') body.append('alt_text', 'different');
    if (variant === 'unknown') body.set('extra', 'value');
    if (variant === 'missing') body.delete('file');
    if (variant === 'empty') body.set('file', new File([], 'empty.txt'));
    if (variant === 'text-file') body.set('file', 'not a file');
    if (variant === 'file-alt') body.set('alt_text', new File(['unexpected'], 'alt.txt'));
    const response = await routeAdminOperation('uploadAdminAsset', request(body), tenant, {}, runtime(async () => { throw new Error('must not mutate'); }));
    assert.equal(response.status, 400, variant);
  }
  const response = await routeAdminOperation('uploadAdminAsset', new Request('http://localhost/api/v1/admin/assets?unexpected=1', { method: 'POST', body: form() }), tenant, {}, runtime(async () => { throw new Error('must not mutate'); }));
  assert.equal(response.status, 400);
});

test('oversized multipart envelope retains the asset 413 response without mutation', async () => {
  const response = await routeAdminOperation('uploadAdminAsset', request(form(), { 'content-length': String(MAX_ASSET_BYTES + 16 * 1024 + 1) }), tenant, {}, runtime(async () => { throw new Error('must not mutate'); }));
  assert.equal(response.status, 413);
  assert.equal((await response.json() as { error: { code: string } }).error.code, 'file_too_large');
});

test('upload cancellation prevents mutation and storage failures retain the recoverable 503', async () => {
  const abort = new AbortController(); abort.abort();
  const canceled = await routeAdminOperation('uploadAdminAsset', new Request('http://localhost/api/v1/admin/assets', { method: 'POST', body: form(), signal: abort.signal }), tenant, {}, runtime(async () => { throw new Error('must not mutate'); }));
  assert.equal(canceled.status, 503);
  const unavailable = await routeAdminOperation('uploadAdminAsset', request(), tenant, {}, runtime(async () => { throw new AssetContentUnavailableError('Storage unavailable.'); }));
  assert.equal(unavailable.status, 503);
});
