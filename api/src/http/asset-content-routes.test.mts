import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import test from 'node:test';
import type { TenantContext } from '../core/tenancy/resolver.ts';
import { routeAdminOperation } from './admin-routes.ts';

const publicTenant: TenantContext = {
  network_id: '1',
  network_name: 'Network',
  site_id: '2',
  site_name: 'Public Site',
  site_icon_url: null,
  url: 'http://public.localhost:3000',
  scope: 'site',
  status: 'public',
  origin: 'http://public.localhost:3000',
  path_prefix: '/',
};

test('asset content streams a bounded byte range with canonical response headers', async () => {
  let requestedRange: Readonly<{ start: number; end: number }> | undefined;
  const response = await routeAdminOperation(
    'getAssetContent',
    new Request('http://public.localhost:3000/api/v1/assets/7/content', {
      headers: { Range: 'bytes=2-5' },
    }),
    publicTenant,
    { assetId: '7' },
    {
      assets: {
        streamContent: async (_tenant: TenantContext, assetId: string, range?: Readonly<{ start: number; end: number }>) => {
          assert.equal(assetId, '7');
          requestedRange = range;
          return {
            asset: { mime_type: 'text/plain', original_name: 'sample.txt' },
            size: 10,
            range,
            stream: Readable.from([Buffer.from('2345')]),
          };
        },
      },
    } as never,
  );

  assert.deepEqual(requestedRange, { start: 2, end: 5 });
  assert.equal(response.status, 206);
  assert.equal(response.headers.get('accept-ranges'), 'bytes');
  assert.equal(response.headers.get('content-length'), '4');
  assert.equal(response.headers.get('content-range'), 'bytes 2-5/10');
  assert.equal(await response.text(), '2345');
});

test('asset content rejects malformed ranges before storage access', async () => {
  let contentRead = false;
  const response = await routeAdminOperation(
    'getAssetContent',
    new Request('http://public.localhost:3000/api/v1/assets/7/content', {
      headers: { Range: 'bytes=2-' },
    }),
    publicTenant,
    { assetId: '7' },
    {
      assets: {
        streamContent: async () => {
          contentRead = true;
          throw new Error('must not read malformed ranges');
        },
      },
    } as never,
  );

  assert.equal(contentRead, false);
  assert.equal(response.status, 416);
  assert.equal(response.headers.get('content-range'), 'bytes */*');
});
